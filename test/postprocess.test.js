// postProcess for a site at the root of its domain (baseURL https://host/), next to the prefixed case the API tests cover.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { postProcess } from '../lib/build.js';

function site(baseURL) {
  return { build: { baseURL }, postProcess: { relativizeHTML: true, directoryIndexLinks: true } };
}
function build(files) {
  const dest = fs.mkdtempSync(path.join(os.tmpdir(), 'hsm-pp-'));
  for (const [rel, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dest, rel)), { recursive: true });
    fs.writeFileSync(path.join(dest, rel), text);
  }
  return dest;
}
const job = { log() {} };

test('root site: absolute links become root paths, folders get index.html, everything else is left alone', async () => {
  const page = [
    '<a href="https://example.test/posts/">posts</a>',            // folder, absolute
    '<a href="https://example.test">home</a>',                     // the bare origin: must not become href=""
    '<a href="https://example.test/#about">about</a>',
    '<a href="/posts/a.html">a</a>',                               // already a file
    '<a href="/tags/x">tag</a>',                                   // uglyURLs: really tags/x.html
    '<video src="/mysite/public/files/v.mp4"></video>',            // an old production path: not in this build
    '<a href="//cdn.example.org/lib.js">cdn</a>',                  // protocol-relative: someone else
    '<a href="https://other.test/posts/">other</a>',               // another site with the same path
    '<a href="">self</a>',
    '<p>1 / 2 and /etc/hosts</p>',
  ].join('\n');
  const dest = build({
    'index.html': page, 'posts/index.html': 'x', 'posts/a.html': 'x', 'tags/x.html': 'x',
    'sitemap.xml': '<urlset><url><loc>https://example.test/posts/</loc></url><url><loc>https://example.test/posts/a.html</loc></url></urlset>',
  });
  await postProcess(job, site('https://example.test/'), dest);
  const out = fs.readFileSync(path.join(dest, 'index.html'), 'utf8');
  assert.match(out, /href="\/posts\/index\.html">posts/);
  assert.match(out, /href="\/index\.html">home/);
  assert.match(out, /href="\/index\.html#about">about/);
  assert.match(out, /href="\/posts\/a\.html">a</);
  assert.match(out, /href="\/tags\/x\.html">tag/);
  assert.match(out, /src="\/mysite\/public\/files\/v\.mp4"/);
  assert.match(out, /href="\/\/cdn\.example\.org\/lib\.js"/);
  assert.match(out, /href="https:\/\/other\.test\/posts\/">other/);
  assert.match(out, /href="">self/);
  assert.match(out, /<p>1 \/ 2 and \/etc\/hosts<\/p>/);
  const sitemap = fs.readFileSync(path.join(dest, 'sitemap.xml'), 'utf8');
  assert.match(sitemap, /<loc>https:\/\/example\.test\/posts\/index\.html<\/loc>/, 'sitemap keeps absolute URLs, folders fixed');
  assert.match(sitemap, /<loc>https:\/\/example\.test\/posts\/a\.html<\/loc>/);
});

test('prefixed site: unchanged behaviour', async () => {
  const dest = build({
    'index.html': '<a href="https://example.test/mysite/public/posts/">p</a><a href="https://example.test/mysite/public">h</a>',
    'posts/index.html': 'x',
  });
  await postProcess(job, site('https://example.test/mysite/public/'), dest);
  const out = fs.readFileSync(path.join(dest, 'index.html'), 'utf8');
  assert.match(out, /href="\/mysite\/public\/posts\/index\.html"/);
  assert.match(out, /href="\/mysite\/public\/index\.html"/);
});
