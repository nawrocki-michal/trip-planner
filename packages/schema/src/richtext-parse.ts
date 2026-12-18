/**
 * RichText is a deliberately tiny markdown subset written by the host model:
 *   **bold**            (may contain links)
 *   [label](https://…)  (https only, label is plain text or bold)
 * Everything else is literal text. Renderers turn the AST into DOM nodes with
 * textContent, never innerHTML.
 */
export type RichNode =
  | { type: 'text'; value: string }
  | { type: 'strong'; children: RichNode[] }
  | { type: 'link'; href: string; children: RichNode[] };

// URL may contain balanced parentheses, e.g. https://pl.wikipedia.org/wiki/Foo_(bar)
const LINK_RE = /\[([^\]\n]{1,200})\]\(((?:[^()\s]|\([^()\s]*\)){1,2000})\)/y;

export function isSafeHref(href: string): boolean {
  try {
    const u = new URL(href);
    return u.protocol === 'https:' && u.username === '' && u.password === '';
  } catch {
    return false;
  }
}

function parseInline(src: string, allowStrong: boolean, allowLink: boolean): RichNode[] {
  const out: RichNode[] = [];
  let buf = '';
  const flush = () => {
    if (buf) out.push({ type: 'text', value: buf });
    buf = '';
  };
  let i = 0;
  while (i < src.length) {
    if (allowStrong && src.startsWith('**', i)) {
      const end = src.indexOf('**', i + 2);
      if (end > i + 2) {
        flush();
        out.push({ type: 'strong', children: parseInline(src.slice(i + 2, end), false, allowLink) });
        i = end + 2;
        continue;
      }
    }
    if (allowLink && src[i] === '[') {
      LINK_RE.lastIndex = i;
      const m = LINK_RE.exec(src);
      if (m && isSafeHref(m[2]!)) {
        flush();
        out.push({ type: 'link', href: m[2]!, children: parseInline(m[1]!, allowStrong, false) });
        i = LINK_RE.lastIndex;
        continue;
      }
    }
    buf += src[i];
    i++;
  }
  flush();
  return out;
}

export function parseRichText(src: string): RichNode[] {
  return parseInline(src, true, true);
}

export function richTextToPlain(src: string): string {
  const walk = (nodes: RichNode[]): string =>
    nodes.map((n) => (n.type === 'text' ? n.value : walk(n.children))).join('');
  return walk(parseRichText(src));
}
