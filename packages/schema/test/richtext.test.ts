import { describe, expect, test } from 'vitest';
import { parseRichText, RichText, richTextToPlain } from '../src/index.ts';

describe('parseRichText', () => {
  test('bold and plain text', () => {
    expect(parseRichText('**Gondola z Olang** i 1–2 h')).toEqual([
      { type: 'strong', children: [{ type: 'text', value: 'Gondola z Olang' }] },
      { type: 'text', value: ' i 1–2 h' },
    ]);
  });

  test('link inside bold', () => {
    expect(parseRichText('**[Graziani](https://example.com/a)** ok')).toEqual([
      {
        type: 'strong',
        children: [
          { type: 'link', href: 'https://example.com/a', children: [{ type: 'text', value: 'Graziani' }] },
        ],
      },
      { type: 'text', value: ' ok' },
    ]);
  });

  test('non-https links stay literal text', () => {
    for (const href of [
      'javascript:alert(1)',
      'http://example.com',
      'data:text/html,x',
      'https://u:p@example.com',
    ]) {
      const nodes = parseRichText(`[x](${href})`);
      expect(nodes).toEqual([{ type: 'text', value: `[x](${href})` }]);
    }
  });

  test('links with balanced parentheses', () => {
    expect(parseRichText('[Foo](https://pl.wikipedia.org/wiki/Foo_(bar)) dalej')).toEqual([
      {
        type: 'link',
        href: 'https://pl.wikipedia.org/wiki/Foo_(bar)',
        children: [{ type: 'text', value: 'Foo' }],
      },
      { type: 'text', value: ' dalej' },
    ]);
  });

  test('html is just text for the parser', () => {
    expect(richTextToPlain('<img src=x onerror=alert(1)>')).toBe('<img src=x onerror=alert(1)>');
  });

  test('unclosed bold is literal', () => {
    expect(richTextToPlain('a ** b')).toBe('a ** b');
  });
});

describe('RichText schema', () => {
  test('rejects html and unsafe links with a readable message', () => {
    const r1 = RichText.safeParse('<b>x</b>');
    expect(r1.success).toBe(false);
    const r2 = RichText.safeParse('[x](javascript:alert(1))');
    expect(r2.success).toBe(false);
    expect(r2.error?.issues[0]?.message).toContain('https://');
  });

  test('accepts the PoC style', () => {
    expect(RichText.safeParse('**Loop start.** Orange signs = clockwise').success).toBe(true);
  });
});
