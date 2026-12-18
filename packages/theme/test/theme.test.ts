import { PALETTES } from '@trip-planner/schema';
import { expect, test } from 'vitest';
import { PALETTE_TOKENS, themeCss, themeTokens } from '../src/index.ts';

test('rose + mountains reproduces the PoC tokens', () => {
  const { light, dark } = themeTokens('rose', 'mountains');
  expect(light['--accent']).toBe('#C93D6E');
  expect(light['--sky-bot']).toBe('#F5D3E0');
  expect(dark['--sky-top']).toBe('#0A1420');
});

test('every palette defines the same tokens', () => {
  const keys = Object.keys(PALETTE_TOKENS.rose.light).sort();
  for (const p of PALETTES) {
    expect(Object.keys(PALETTE_TOKENS[p].light).sort()).toEqual(keys);
    expect(Object.keys(PALETTE_TOKENS[p].dark).sort()).toEqual(keys);
  }
});

/** WCAG relative luminance contrast; accent is used for small text on --bg. */
function contrast(a: string, b: string): number {
  const lum = (hex: string) => {
    const c = [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255);
    const [r, g, bl] = c.map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)) as [
      number,
      number,
      number,
    ];
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p) as [number, number];
  return (x + 0.05) / (y + 0.05);
}

test('accent is readable on the background in both modes', () => {
  for (const p of PALETTES) {
    const { light, dark } = themeTokens(p, 'mountains');
    expect(contrast(light['--accent']!, light['--bg']!), `${p} light`).toBeGreaterThan(4);
    expect(contrast(dark['--accent']!, dark['--bg']!), `${p} dark`).toBeGreaterThan(4.5);
  }
});

test('css has light, system dark and forced dark blocks', () => {
  const css = themeCss('ocean', 'sea');
  expect(css).toContain(':root{');
  expect(css).toContain('prefers-color-scheme:dark');
  expect(css).toContain(':root[data-theme="dark"]');
});
