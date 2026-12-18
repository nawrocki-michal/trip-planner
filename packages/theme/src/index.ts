import type { PaletteId, SceneId } from '@trip-planner/schema';

/**
 * Visual tokens shared by the renderer, the MCP widgets and the OG image generator.
 * `rose` + `mountains` are the PoC values one-to-one.
 */
export type Tokens = Record<string, string>;
interface Pair {
  light: Tokens;
  dark: Tokens;
}

const NEUTRAL: Pair = {
  light: {
    '--bg': '#EEF2F5',
    '--surface': '#FFFFFF',
    '--ink': '#13202B',
    '--muted': '#5A6977',
    '--line': '#D5DEE5',
    '--p-blue': '#2463D1',
    '--p-red': '#CF3434',
    '--p-black': '#13202B',
    '--p-black-fg': '#FFFFFF',
    '--ok': '#2E8A57',
  },
  dark: {
    '--bg': '#0E161D',
    '--surface': '#17222C',
    '--ink': '#E6EDF2',
    '--muted': '#93A3B1',
    '--line': '#283744',
    '--p-blue': '#5B8FEA',
    '--p-red': '#EE6262',
    '--p-black': '#E6EDF2',
    '--p-black-fg': '#0E161D',
    '--ok': '#5CC28A',
  },
};

const accent = (a: string, soft: string, sky: string, da: string, dsoft: string, dsky: string): Pair => ({
  light: { '--accent': a, '--accent-soft': soft, '--sky-bot': sky, '--cabin': a },
  dark: { '--accent': da, '--accent-soft': dsoft, '--sky-bot': dsky, '--cabin': da },
});

export const PALETTE_TOKENS: Record<PaletteId, Pair> = {
  rose: accent('#C93D6E', '#F7E3EB', '#F5D3E0', '#F2759F', '#3A2230', '#3B2338'),
  ocean: accent('#0B6F91', '#DDF0F6', '#CFE8F0', '#4FC3E0', '#12313B', '#13303A'),
  forest: accent('#2F7D4F', '#E0F0E6', '#DCEBD9', '#6CCB8F', '#173326', '#1C3326'),
  sunset: accent('#BF5420', '#FBE6DA', '#F8D9C4', '#F3925E', '#3B2519', '#3D2618'),
  slate: accent('#4B5BD6', '#E4E7FB', '#DDE1F5', '#8D99F5', '#23284A', '#262B4A'),
};

export type RenderedScene = 'mountains' | 'sea' | 'city';
/** Scenes without their own drawing yet use the closest implemented one. */
export const SCENE_FALLBACK: Record<SceneId, RenderedScene> = {
  mountains: 'mountains',
  sea: 'sea',
  city: 'city',
  desert: 'sea',
  tropics: 'sea',
  countryside: 'mountains',
};

export const SCENE_TOKENS: Record<RenderedScene, Pair> = {
  mountains: {
    light: {
      '--sky-top': '#B7CDE2',
      '--far': '#8FA3B7',
      '--far-snow': '#E9EFF5',
      '--near': '#F8FBFD',
      '--near-shade': '#D3DEE8',
      '--cable': '#3A4A58',
      '--flake': '#FFFFFF',
    },
    dark: {
      '--sky-top': '#0A1420',
      '--far': '#2B3B4C',
      '--far-snow': '#5C6E80',
      '--near': '#C9D6E1',
      '--near-shade': '#93A5B5',
      '--cable': '#93A3B1',
      '--flake': '#E6EDF2',
    },
  },
  sea: {
    light: {
      '--sky-top': '#BFE3F2',
      '--sea-top': '#3E9EC4',
      '--sea-bot': '#1F6F99',
      '--sun': '#FFD27A',
      '--sand': '#F2E2C4',
      '--foam': '#FFFFFF',
      '--cable': '#3A4A58',
    },
    dark: {
      '--sky-top': '#07131F',
      '--sea-top': '#123E57',
      '--sea-bot': '#0A2536',
      '--sun': '#F4E9C8',
      '--sand': '#4A4131',
      '--foam': '#A9C4D4',
      '--cable': '#93A3B1',
    },
  },
  city: {
    light: {
      '--sky-top': '#C8D6E5',
      '--bld-far': '#A3B2C2',
      '--bld-near': '#5E6E7E',
      '--window': '#FFE7A3',
      '--cable': '#3A4A58',
    },
    dark: {
      '--sky-top': '#0A1420',
      '--bld-far': '#22303D',
      '--bld-near': '#33475A',
      '--window': '#F2C66B',
      '--cable': '#93A3B1',
    },
  },
};

export const FONT_DISPLAY = '"Barlow Condensed","Arial Narrow",system-ui,sans-serif';
export const FONT_BODY = '"Barlow",system-ui,-apple-system,"Segoe UI",sans-serif';

export function themeTokens(palette: PaletteId, scene: SceneId): Pair {
  const sc = SCENE_TOKENS[SCENE_FALLBACK[scene]];
  const p = PALETTE_TOKENS[palette];
  return {
    light: { ...NEUTRAL.light, ...p.light, ...sc.light },
    dark: { ...NEUTRAL.dark, ...p.dark, ...sc.dark },
  };
}

const decl = (t: Tokens) =>
  Object.entries(t)
    .map(([k, v]) => `${k}:${v}`)
    .join(';');

/**
 * CSS for :root following the same light/dark contract as the PoC:
 * system preference unless `data-theme` forces one.
 */
export function themeCss(palette: PaletteId, scene: SceneId): string {
  const { light, dark } = themeTokens(palette, scene);
  return [
    `:root{${decl(light)};--f-display:${FONT_DISPLAY};--f-body:${FONT_BODY}}`,
    `@media (prefers-color-scheme:dark){:root:not([data-theme="light"]){${decl(dark)};color-scheme:dark}}`,
    `:root[data-theme="dark"]{${decl(dark)};color-scheme:dark}`,
  ].join('\n');
}
