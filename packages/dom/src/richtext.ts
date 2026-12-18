import { parseRichText, type RichNode } from '@trip-planner/schema/richtext';
import type { Child } from './dom.ts';
import { h } from './dom.ts';

function toNodes(nodes: RichNode[]): Child[] {
  return nodes.map((n) => {
    if (n.type === 'text') return n.value;
    if (n.type === 'strong') return h('strong', null, toNodes(n.children));
    return h('a', { href: n.href, target: '_blank', rel: 'noopener noreferrer' }, toNodes(n.children));
  });
}

/** RichText → DOM nodes. Links were checked to be https by the parser. */
export function rich(src: string | undefined): Child[] {
  return src ? toNodes(parseRichText(src)) : [];
}
