// Live-preview renderer: structure, line tags, math, and fidelity against Hugo's real output.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { renderMarkdown, headingId, previewAssetUrl } from '../public/markdown.js';

const doc = `---
title: "T"
---
## Intro **bold**

Para with $A\\vec{x}$ and a [link](https://x.y) and ![img](pic.png).

$$\\begin{bmatrix}1 & 3 \\\\\\\\ 3 & 12\\end{bmatrix}$$

\`\`\`bash
echo "hi"
\`\`\`

<video src="clip.mp4" controls></video>

- one
- two

| a | b |
|---|--:|
| 1 | 2 |
`;

test('every top-level block carries its source line (front matter counted)', () => {
  const html = renderMarkdown(doc);
  const lines = [...html.matchAll(/<(\w+)[^>]*data-line="(\d+)"/g)].map((m) => [m[1], Number(m[2])]);
  assert.deepEqual(lines, [['h2', 3], ['p', 5], ['p', 7], ['div', 9], ['div', 13], ['ul', 15], ['table', 18]]);
  const src = doc.split('\n');
  assert.match(src[3], /^## Intro/);
  assert.match(src[15], /^- one/);
});

test('headings get goldmark-style ids; external links open in a new tab; images resolve', () => {
  const html = renderMarkdown(doc, { url: (u, kind) => (kind === 'img' ? `/raw/${u}` : u) });
  assert.match(html, /<h2 id="intro-bold"/);
  assert.match(html, /<a href="https:\/\/x\.y" target="_blank" rel="noopener">link<\/a>/);
  assert.match(html, /<img src="\/raw\/pic\.png" alt="img">/);
  assert.match(html, /<video src="clip\.mp4" controls><\/video>/, 'raw HTML passes through (unsafe: true)');
  assert.equal(headingId('3. Least Squares — Approximation'), '3-least-squares--approximation');
});

test('math is protected from Markdown and unescaped like the page (no KaTeX → text)', () => {
  const html = renderMarkdown('a_1 and $x_1 + y_2$ and $$\\begin{bmatrix}1 \\\\\\\\ 2\\end{bmatrix}$$');
  assert.doesNotMatch(html, /<em>/, 'underscores inside math are not emphasis');
  assert.match(html, /\$\$\\begin\{bmatrix\}1 \\\\ 2\\end\{bmatrix\}\$\$/, '\\\\\\\\ reaches KaTeX as \\\\');
});

test('with real KaTeX, every equation in the posts renders without errors', () => {
  const site = path.join(os.homedir(), 'pradeepr.cloud');
  if (!fs.existsSync(path.join(site, 'node_modules', 'katex'))) return;
  const katex = createRequire(path.join(site, 'package.json'))('katex');
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
  let eq = 0;
  for (const f of walk(path.join(site, 'content')).filter((x) => x.endsWith('.md'))) {
    const html = renderMarkdown(fs.readFileSync(f, 'utf8'), { katex });
    eq += (html.match(/class="katex"/g) || []).length;
    assert.doesNotMatch(html, /katex-error/, `KaTeX error in ${f}`);
  }
  assert.ok(eq > 200, `only ${eq} equations rendered`);
  console.log(`  ${eq} equations rendered by KaTeX ${katex.version}`);
});

test('fidelity: reproduces Hugo’s own rendering of every real post, block for block', () => {
  let hugo = true;
  try { execFileSync('hugo', ['version'], { stdio: 'ignore' }); } catch { hugo = false; }
  const sites = ['pradeepr.cloud', 'ananyareddy.com'].map((s) => path.join(os.homedir(), s)).filter((s) => fs.existsSync(s));
  if (!hugo || !sites.length) return;
  for (const s of sites) {
    const out = execFileSync(process.execPath, [new URL('./tools/fidelity.mjs', import.meta.url).pathname, s], { stdio: ['ignore', 'pipe', 'ignore'] }).toString();
    const m = out.match(/(\d+)\/(\d+) Hugo blocks/);
    console.log(`  ${out.split('\n')[0]}`);
    assert.ok(m && Number(m[1]) / Number(m[2]) >= 0.98, out);
  }
});

test('live preview: root-relative media resolve into the preview build, nothing else changes', () => {
  const base = '/preview/pradeepr-cloud/';
  const prod = '/mysite/public/';
  assert.equal(previewAssetUrl('/images/content/solution_arch.gif', base, prod), '/preview/pradeepr-cloud/images/content/solution_arch.gif');
  assert.equal(previewAssetUrl('/images/a b.png?x=1#t=5', base, prod), '/preview/pradeepr-cloud/images/a b.png?x=1#t=5');
  for (const keep of ['/preview/pradeepr-cloud/images/x.png', '/mysite/public/images/x.png', '/api/sites/x/raw?path=a', '/vendor/katex/x.css',
    'https://cdn.example/x.png', '//cdn.example/x.png', 'hero.svg', '../x.png', '#frag', '', undefined]) {
    assert.equal(previewAssetUrl(keep, base, prod), keep, `unchanged: ${keep}`);
  }
  // a root-hosted site has no production prefix; its root-relative media still go to the preview build
  assert.equal(previewAssetUrl('/images/x.png', '/preview/ananyareddy-com/', ''), '/preview/ananyareddy-com/images/x.png');
  // the renderer passes image URLs through opts.url, so the Markdown source is never rewritten
  const html = renderMarkdown('![arch](/images/content/solution_arch.gif)\n', { url: (u, k) => (k === 'img' ? previewAssetUrl(u, base, prod) : u) });
  assert.match(html, /src="\/preview\/pradeepr-cloud\/images\/content\/solution_arch\.gif"/);
});


test('codeBlocks: "toha" wraps fences like Toha 4.17+ (stable ids, JSON blob, no </script> escape)', () => {
  const md = 'x\n\n```\nreplicaCount: 6\n</script>\n```\n\n```yaml\na: 1\n```\n\n```\nreplicaCount: 6\n</script>\n```\n';
  const html = renderMarkdown(md, { codeBlocks: 'toha' });
  assert.equal(html, renderMarkdown(md, { codeBlocks: 'toha' }), 'same output on every render');
  assert.equal((html.match(/<div class="code-block" data-code-block data-line="\d+">/g) || []).length, 3);
  const ids = [...html.matchAll(/class="code-block-full" id="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(ids[2], `${ids[0]}-2`, 'a repeated block gets a distinct id');
  assert.match(html, /<div class="code-block-full" id="[^"]+"><div class="highlight"><pre tabindex="0" style="[^"]+"><code class="language-yaml" data-lang="yaml">a: 1\n<\/code><\/pre><\/div><\/div>/);
  const blobs = [...html.matchAll(/<script type="application\/json" class="code-block-data">(.*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
  assert.deepEqual(blobs.map((b) => b.title), ['Code', 'yaml', 'Code']);
  assert.equal(blobs[0].source, 'replicaCount: 6\n</script>\n');
  assert.ok(!/"source":"[^"]*<\/script>/.test(html), 'the source cannot end the <script> early');
});

test('codeBlocks default is the plain Hugo output (no wrapper)', () => {
  assert.equal(renderMarkdown('```\na\n```\n'), '<pre tabindex="0" data-line="0"><code>a\n</code></pre>\n');
});

test('code spans inside link text render (they used to come out as "undefined")', () => {
  const r = (s) => renderMarkdown(s);
  assert.match(r('created with [`rc`](https://github.com/rustfs/cli), the client'), /<a href="https:\/\/github\.com\/rustfs\/cli"[^>]*><code>rc<\/code><\/a>, the client/);
  assert.match(r('see [the `rc` docs](https://x)'), />the <code>rc<\/code> docs<\/a>/);
  assert.doesNotMatch(r('[**`a_b`** and *c*](https://x)'), /undefined/);
});

test('ref/relref shortcodes resolve through opts.ref, like Hugo does at build time', () => {
  const ref = (t) => (t === 'posts/Series/Part 3 - Object Storage/index.md' ? '/preview/s/posts/series/part-3.html' : null);
  const r = (s) => renderMarkdown(s, { ref });
  assert.match(r('since [Part 3]({{< relref "posts/Series/Part 3 - Object Storage/index.md" >}}).'),
    /since <a href="\/preview\/s\/posts\/series\/part-3\.html">Part 3<\/a>\./);
  assert.match(r('see [x]({{% ref "posts/Series/Part 3 - Object Storage/index.md" %}})'), /href="\/preview\/s\/posts\/series\/part-3\.html"/);
  assert.match(r('a [missing]({{< relref "posts/nope.md" >}}) link'), /<a href="#">missing<\/a>/);
  assert.match(r('literal `{{< relref "x" >}}` in code'), /<code>\{\{&lt; relref &quot;x&quot; &gt;\}\}<\/code>/);
  assert.doesNotMatch(renderMarkdown('[a]({{< relref "posts/x.md" >}})'), /relref|undefined/, 'no resolver: still a link, not raw text');
});
