// The per-line syntax overlay (public/overlay.js), and the two crashes the fuzzers found (2026-12-26).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { splitLines, patchLines, lineMarkup } from '../public/overlay.js';
import { highlightRaw } from '../public/highlight.js';
import { renderMarkdown } from '../public/markdown.js';

const text = (html) => html.replace(/<[^>]*>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
const balanced = (html) => {
  const st = [];
  for (const m of html.matchAll(/<(\/?)([a-z][\w-]*)[^>]*>/gi)) {
    if (m[1]) { if (st.pop() !== m[2]) return false; } else if (!/\/>$/.test(m[0])) st.push(m[2]);
  }
  return st.length === 0;
};

test('splitLines: one balanced line per source line, and the text comes back exactly', () => {
  const src = '---\ntitle: "x"\n---\n\nSome *em\nphasis* and `code`\n\n```sh\n$ ls\n```\n\n$$a\nb$$\n';
  const lines = splitLines(highlightRaw(src, 'post.md'));
  assert.equal(lines.length, src.split('\n').length);
  for (const l of lines) assert.ok(balanced(l), `unbalanced: ${l}`);
  assert.equal(lines.map(text).join('\n'), src);
});

test('splitLines on every real post (if present): balanced lines, exact text', () => {
  const dir = process.env.HSM_POSTS_DIR;
  if (!dir || !fs.existsSync(dir)) return;
  const files = [];
  (function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (p.endsWith('.md')) files.push(p); } })(dir);
  for (const f of files) {
    const src = fs.readFileSync(f, 'utf8');
    const lines = splitLines(highlightRaw(src, f));
    assert.equal(lines.length, src.split('\n').length, f);
    assert.ok(lines.every(balanced), f);
    assert.equal(lines.map(text).join('\n'), src, f);
  }
});

// a container with just what patchLines touches
function fakeContainer() {
  const c = { children: [], created: 0 };
  const node = (l, html) => {
    const n = { html, firstChild: { dataset: { l: String(l) } }, remove() { c.children.splice(c.children.indexOf(n), 1); } };
    return n;
  };
  c.parse = (markup) => [...markup.matchAll(/<span class="l"><i class="ln" data-l="(\d+)"><\/i>(.*?)<\/span>(?=<span class="l">|$)/gs)].map((m) => { c.created++; return node(m[1], m[2]); });
  c.replaceChildren = (...ns) => { c.children = ns; };
  c.insertBefore = (n, before) => { const i = before ? c.children.indexOf(before) : c.children.length; c.children.splice(i, 0, n); };
  return c;
}
const lineNumbers = (c) => c.children.map((n) => n.firstChild.dataset.l).join(',');

test('patchLines: a keystroke replaces only its line; adding a line renumbers those after it', () => {
  const c = fakeContainer();
  let cur = patchLines(c, [], ['a', 'b', 'c', 'd'], c.parse);
  assert.equal(c.created, 4);
  c.created = 0;
  cur = patchLines(c, cur, ['a', 'bX', 'c', 'd'], c.parse);
  assert.equal(c.created, 1, 'one line rebuilt');
  assert.deepEqual(c.children.map((n) => n.html), ['a', 'bX', 'c', 'd']);
  c.created = 0;
  cur = patchLines(c, cur, ['a', 'bX', 'new', 'c', 'd'], c.parse);
  assert.equal(c.created, 1, 'only the new line is created');
  assert.equal(lineNumbers(c), '0,1,2,3,4', 'markers after the insert renumbered');
  cur = patchLines(c, cur, ['a', 'd'], c.parse);
  assert.deepEqual(c.children.map((n) => n.html), ['a', 'd']);
  assert.equal(lineNumbers(c), '0,1');
  // out of step with what it thinks is shown: rebuild rather than patch the wrong nodes
  c.children.pop();
  c.created = 0;
  patchLines(c, cur, ['a', 'd'], c.parse);
  assert.equal(c.created, 2);
});

test('lineMarkup keeps an empty line one line high', () => {
  assert.match(lineMarkup('', 7), /data-l="7"><\/i>​<\/span>$/);
});

test('renderMarkdown survives a half-typed link with a stray "%" (it threw URIError)', () => {
  assert.doesNotThrow(() => renderMarkdown('A [link](https://example.com/a% and more', {}));
  assert.match(renderMarkdown('[x](https://example.com/100%25)', {}), /href="https:\/\/example\.com\/100%25"/);
});

test('a line with no text keeps its height even when it is only tags (blank lines in code blocks, front matter, strings)', () => {
  const src = '---\ntitle: "x"\n\ndraft: true\n---\n\n```python\ndef f():\n\n    """doc\n\n    end"""\n```\n';
  const lines = splitLines(highlightRaw(src, 'post.md'));
  lines.forEach((h, i) => {
    const visible = lineMarkup(h, i).replace(/<[^>]*>/g, '');
    assert.ok(visible.length > 0, `line ${i} (${JSON.stringify(src.split('\n')[i])}) would collapse: ${h}`);
  });
  assert.match(lineMarkup('<span class="t-codeblock"></span>', 3), /<span class="t-codeblock"><\/span>​<\/span>$/);
  assert.doesNotMatch(lineMarkup('<span class="t-codeblock">x</span>', 3), /​/, 'no extra character on a line with text');
});
