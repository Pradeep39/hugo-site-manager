// The syntax overlay, one element per source line, patched in place.
//
// Rebuilding the whole overlay with innerHTML on every keystroke made the browser lay out (re-wrap) the entire file
// for each key, and reading a size right after forced it inside the keystroke: on a long post that grew into
// multi-hundred-millisecond tasks and "page unresponsive". Now each source line is its own block, and a keystroke
// replaces only the lines whose highlighted HTML changed (usually one), so only that paragraph is laid out again.

/** Split highlighted HTML into one balanced HTML string per source line: tags open at a line end are closed there
 *  and reopened on the next line, so every line renders on its own. Tags never contain "\n". */
export function splitLines(html) {
  const lines = [];
  const open = []; // [name, openingTag]
  let cur = '';
  const re = /<(\/?)([a-zA-Z][\w-]*)[^>]*>|\n|[^<\n]+|</g;
  for (let m; (m = re.exec(html));) {
    const t = m[0];
    if (t === '\n') {
      lines.push(cur + open.map(([n]) => `</${n}>`).reverse().join(''));
      cur = open.map(([, tag]) => tag).join('');
    } else if (m[2]) {
      cur += t;
      if (m[1]) { // a closing tag: drop the innermost open tag of that name
        for (let k = open.length - 1; k >= 0; k--) if (open[k][0] === m[2]) { open.splice(k, 1); break; }
      } else if (!/\/>$/.test(t) && !/^(br|img|hr|wbr|input)$/i.test(m[2])) open.push([m[2], t]);
    } else cur += t;
  }
  lines.push(cur);
  return lines;
}

/** The markup of line i: its scroll-sync marker, then the line. A line with no text (empty, or only tags, as inside a
 *  code block or the front matter) gets a zero-width space, or its block would collapse to no height. */
export const lineMarkup = (html, i) =>
  `<span class="l"><i class="ln" data-l="${i}"></i>${html}${html.replace(/<[^>]*>/g, '') ? '' : '\u200b'}</span>`;

/**
 * Patch `container` (whose children are the lines of `prev`) to show `next`: keep the unchanged lines at both ends,
 * replace only the middle. `parse(html)` turns markup into nodes (a <template> in the browser). Returns `next`.
 */
export function patchLines(container, prev, next, parse) {
  let a = 0;
  while (a < prev.length && a < next.length && prev[a] === next[a]) a++;
  let b = 0;
  while (b < prev.length - a && b < next.length - a && prev[prev.length - 1 - b] === next[next.length - 1 - b]) b++;
  const kids = container.children;
  if (kids.length !== prev.length) { // out of step (first render, or someone else touched it): rebuild
    container.replaceChildren(...parse(next.map(lineMarkup).join('')));
    return next;
  }
  for (let k = prev.length - b - 1; k >= a; k--) kids[k].remove();
  const fresh = parse(next.slice(a, next.length - b).map((h, i) => lineMarkup(h, a + i)).join(''));
  const before = kids[a] || null;
  for (const n of fresh) container.insertBefore(n, before);
  if (prev.length !== next.length) { // lines after the edit moved: renumber their markers (attributes only, no layout)
    for (let k = next.length - b; k < next.length; k++) kids[k].firstChild.dataset.l = String(k);
  }
  return next;
}
