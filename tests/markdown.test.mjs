import test from 'node:test';
import assert from 'node:assert/strict';
import '../extension/shared/markdown.js';

const { parse, inline } = globalThis.ZhMarkdown;

// Compact text form of an inline tree, e.g. "a<strong>b</strong>".
function flat(nodes) {
  return nodes.map((n) => {
    if (n.type === 'text') return n.text;
    if (n.type === 'br') return '<br>';
    if (n.type === 'code') return `<code>${n.text}</code>`;
    if (n.type === 'link') return `<a ${n.href}>${flat(n.children)}</a>`;
    return `<${n.type}>${flat(n.children)}</${n.type}>`;
  }).join('');
}

test('emphasis, strong, strike and code', () => {
  assert.equal(flat(inline('a **b** *c* _d_ __e__ ~~f~~ `g`')), 'a <strong>b</strong> <em>c</em> <em>d</em> <strong>e</strong> <del>f</del> <code>g</code>');
  assert.equal(flat(inline('***both***')), '<strong><em>both</em></strong>');
  assert.equal(flat(inline('*it **bold** it*')), '<em>it <strong>bold</strong> it</em>');
  assert.equal(flat(inline('**学习** (xuéxí)')), '<strong>学习</strong> (xuéxí)');
});

test('code spans keep their content literal', () => {
  assert.equal(flat(inline('`**not bold**`')), '<code>**not bold**</code>');
  assert.equal(flat(inline('`` a`b ``')), '<code>a`b</code>');
});

test('unclosed and non-flanking markers stay literal', () => {
  assert.equal(flat(inline('**half done')), '**half done');
  assert.equal(flat(inline('2 * 3 * 4')), '2 * 3 * 4');
  assert.equal(flat(inline('snake_case_name')), 'snake_case_name');
  assert.equal(flat(inline('`open')), '`open');
  assert.equal(flat(inline('\\*escaped\\*')), '*escaped*');
});

test('links only for http(s)', () => {
  assert.equal(flat(inline('[MDBG](https://mdbg.net)')), '<a https://mdbg.net>MDBG</a>');
  assert.equal(flat(inline('[x](javascript:alert(1))')), 'x)');
  assert.equal(flat(inline('[x](data:text/html,hi)')), 'x');
});

test('headings, paragraphs and line breaks', () => {
  const b = parse('# Title\n\n### Meaning ###\nLine one\nline two\n\nNext');
  assert.deepEqual(b.map((x) => x.type), ['heading', 'heading', 'paragraph', 'paragraph']);
  assert.equal(b[0].level, 1);
  assert.equal(b[1].level, 3);
  assert.equal(flat(b[1].children), 'Meaning');
  assert.equal(flat(b[2].children), 'Line one<br>line two');
});

test('nested blockquotes', () => {
  const [q] = parse('> outer\n> > inner\n> back');
  assert.equal(q.type, 'blockquote');
  assert.equal(q.children[0].type, 'paragraph');
  assert.equal(q.children[1].type, 'blockquote');
  assert.equal(flat(q.children[1].children[0].children), 'inner');
  assert.equal(flat(q.children[2].children), 'back');
});

test('bullet and numbered lists with nesting', () => {
  const [ul, ol] = parse('- one\n- **two**\n  - two a\n  - two b\n- three\n\n3. c\n4. d');
  assert.equal(ul.type, 'list');
  assert.equal(ul.ordered, false);
  assert.equal(ul.items.length, 3);
  assert.equal(flat(ul.items[1].children), '<strong>two</strong>');
  assert.equal(ul.items[1].lists[0].items.length, 2);
  assert.equal(ol.ordered, true);
  assert.equal(ol.start, 3);
  assert.equal(ol.items.length, 2);
});

test('loose lists and continuation lines', () => {
  const blocks = parse('1. 我在**学习**中文。\n   Wǒ zài xuéxí Zhōngwén.\n\n2. second\n\nAfter');
  assert.equal(blocks.length, 2);
  assert.equal(blocks[0].items.length, 2);
  assert.equal(flat(blocks[0].items[0].children), '我在<strong>学习</strong>中文。<br>Wǒ zài xuéxí Zhōngwén.');
  assert.equal(blocks[1].type, 'paragraph');
});

test('fenced code, also unterminated while streaming', () => {
  assert.deepEqual(parse('```js\nconst a = 1;\n```'), [{ type: 'code', lang: 'js', text: 'const a = 1;' }]);
  assert.deepEqual(parse('```\npartial'), [{ type: 'code', lang: '', text: 'partial' }]);
});

test('horizontal rules', () => {
  assert.deepEqual(parse('a\n\n---\n\nb').map((x) => x.type), ['paragraph', 'hr', 'paragraph']);
});

test('tables', () => {
  const [t] = parse('| Word | Pinyin |\n|:---|---:|\n| 学习 | xuéxí |\n| 中文 | `zhōngwén` |');
  assert.equal(t.type, 'table');
  assert.deepEqual(t.align, ['left', 'right']);
  assert.equal(flat(t.header[1]), 'Pinyin');
  assert.equal(t.rows.length, 2);
  assert.equal(flat(t.rows[1][1]), '<code>zhōngwén</code>');
});

test('a paragraph ends where another block starts', () => {
  const b = parse('Intro:\n- a\n- b\n## Next');
  assert.deepEqual(b.map((x) => x.type), ['paragraph', 'list', 'heading']);
});
