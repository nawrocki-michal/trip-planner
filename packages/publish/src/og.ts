import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { Resvg } from '@resvg/resvg-js';
import { BRAND } from '@trip-planner/i18n';
import type { TripDocument } from '@trip-planner/schema';
import { SCENE_FALLBACK, themeTokens } from '@trip-planner/theme';
import satori from 'satori';
import type { Bytes } from './blob.ts';
import type { PublishedMeta } from './head.ts';
import type { TripImages } from './publish.ts';

/** Link preview image (1200×630) and app icons, rendered at publish time. */

const require = createRequire(import.meta.url);
type Font = { name: string; data: Buffer; weight: 500 | 600 | 700; style: 'normal' };
let fontsPromise: Promise<Font[]> | undefined;

function fonts(): Promise<Font[]> {
  fontsPromise ??= Promise.all(
    (
      [
        ['Barlow Condensed', '@fontsource/barlow-condensed', 700],
        ['Barlow', '@fontsource/barlow', 500],
        ['Barlow', '@fontsource/barlow', 600],
      ] as const
    ).flatMap(([name, pkg, weight]) =>
      ['latin', 'latin-ext'].map(async (subset) => ({
        name,
        weight,
        style: 'normal' as const,
        data: await readFile(
          require.resolve(`${pkg}/files/${pkg.split('/')[1]}-${subset}-${weight}-normal.woff`),
        ),
      })),
    ),
  );
  return fontsPromise;
}

type Node = {
  type: string;
  props: Record<string, unknown> & { style?: Record<string, unknown>; children?: unknown };
};
const el = (
  type: string,
  style: Record<string, unknown>,
  children?: unknown,
  props: Record<string, unknown> = {},
): Node => ({
  type,
  props: { ...props, style, children },
});

/** Scene silhouette as SVG (static shapes, colours from tokens). */
function sceneSvg(
  scene: TripDocument['theme']['scene'],
  c: Record<string, string>,
  w: number,
  h: number,
): string {
  const kind = SCENE_FALLBACK[scene];
  if (kind === 'sea') {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
      <circle cx="${w * 0.78}" cy="${h * 0.42}" r="70" fill="${c['--sun']}"/>
      <rect x="0" y="${h * 0.58}" width="${w}" height="${h * 0.42}" fill="${c['--sea-top']}"/>
      <rect x="0" y="${h * 0.8}" width="${w}" height="${h * 0.2}" fill="${c['--sea-bot']}"/>
      <path d="M0 ${h} L0 ${h * 0.82} Q ${w * 0.25} ${h * 0.84} ${w * 0.45} ${h} Z" fill="${c['--sand']}"/></svg>`;
  }
  if (kind === 'city') {
    let shapes = '';
    // far layer: taller, with domes and spires
    for (let x = -20, i = 0; x < w; i++) {
      const bw = 60 + ((i * 41) % 50);
      const bh = 200 + ((i * 67) % 140);
      const top = h - bh;
      shapes += `<rect x="${x}" y="${top}" width="${bw}" height="${bh}" fill="${c['--bld-far']}"/>`;
      if (i % 3 === 0)
        shapes += `<circle cx="${x + bw / 2}" cy="${top}" r="${bw / 2.6}" fill="${c['--bld-far']}"/>`;
      if (i % 3 === 1)
        shapes += `<path d="M${x + bw * 0.3} ${top} L${x + bw / 2} ${top - bw} L${x + bw * 0.7} ${top} Z" fill="${c['--bld-far']}"/>`;
      x += bw + 2;
    }
    // near layer: gabled houses with lit windows
    for (let x = -10, i = 0; x < w; i++) {
      const bw = 70 + ((i * 29) % 40);
      const bh = 110 + ((i * 47) % 70);
      const top = h - bh;
      shapes += `<rect x="${x}" y="${top}" width="${bw}" height="${bh}" fill="${c['--bld-near']}"/>`;
      shapes += `<path d="M${x - 2} ${top} L${x + bw / 2} ${top - bw * 0.3} L${x + bw + 2} ${top} Z" fill="${c['--bld-near']}"/>`;
      for (let wy = top + 18; wy < h - 20; wy += 26)
        for (let wx = x + 12; wx < x + bw - 16; wx += 20)
          if ((wx * 7 + wy * 3 + i) % 5 < 2)
            shapes += `<rect x="${wx}" y="${wy}" width="8" height="11" fill="${c['--window']}"/>`;
      x += bw + 3;
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${shapes}</svg>`;
  }
  let ridge = `M0 ${h}`;
  for (let x = 0, i = 0; x <= w + 60; x += 60, i++)
    ridge += ` L${x} ${h * (i % 2 ? 0.38 : 0.55) + ((i * 29) % 40)}`;
  ridge += ` L${w} ${h} Z`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
    <path d="${ridge}" fill="${c['--far']}"/>
    <path d="M0 ${h} L0 ${h * 0.8} Q ${w * 0.6} ${h * 0.45} ${w} ${h * 0.85} L${w} ${h} Z" fill="${c['--near']}"/></svg>`;
}

const svgUri = (svg: string) => `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;

function png(svg: string, width: number): Bytes {
  return new Uint8Array(new Resvg(svg, { fitTo: { mode: 'width', value: width } }).render().asPng());
}

export async function renderOgImage(meta: PublishedMeta): Promise<Bytes> {
  const c = themeTokens(meta.palette, meta.scene).light;
  const W = 1200;
  const H = 630;
  const tree = el(
    'div',
    {
      width: W,
      height: H,
      display: 'flex',
      position: 'relative',
      backgroundImage: `linear-gradient(180deg, ${c['--sky-top']} 0%, ${c['--sky-bot']} 75%)`,
      fontFamily: 'Barlow',
    },
    [
      el('img', { position: 'absolute', left: 0, top: 0, width: W, height: H }, undefined, {
        src: svgUri(sceneSvg(meta.scene, c, W, H)),
        width: W,
        height: H,
      }),
      el(
        'div',
        { position: 'absolute', left: 64, top: 56, right: 64, display: 'flex', flexDirection: 'column' },
        [
          el(
            'div',
            {
              fontFamily: 'Barlow Condensed',
              fontWeight: 700,
              fontSize: 112,
              lineHeight: 1,
              color: c['--ink'],
              textTransform: 'uppercase',
            },
            meta.title,
          ),
          el(
            'div',
            { marginTop: 18, fontSize: 40, fontWeight: 500, color: c['--ink'], opacity: 0.8 },
            meta.subtitle,
          ),
        ],
      ),
      el(
        'div',
        {
          position: 'absolute',
          left: 64,
          bottom: 48,
          display: 'flex',
          alignItems: 'center',
          background: c['--surface'],
          color: c['--accent'],
          fontFamily: 'Barlow Condensed',
          fontWeight: 700,
          fontSize: 40,
          padding: '8px 22px',
          borderRadius: 10,
          transform: 'rotate(-2deg)',
        },
        BRAND,
      ),
    ],
  );
  const svg = await satori(tree as never, { width: W, height: H, fonts: await fonts() });
  return png(svg, W);
}

export async function renderIcon(meta: PublishedMeta, size: 192 | 512): Promise<Bytes> {
  const c = themeTokens(meta.palette, meta.scene).light;
  const S = 512;
  const initial = [...meta.title.trim()][0]?.toUpperCase() ?? '•';
  const tree = el(
    'div',
    {
      width: S,
      height: S,
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      background: c['--accent'],
      color: '#FFFFFF',
      fontFamily: 'Barlow Condensed',
      fontWeight: 700,
      fontSize: 300,
    },
    initial,
  );
  const svg = await satori(tree as never, { width: S, height: S, fonts: await fonts() });
  return png(svg, size);
}

export async function renderTripImages(meta: PublishedMeta): Promise<TripImages> {
  const [og, icon192, icon512] = await Promise.all([
    renderOgImage(meta),
    renderIcon(meta, 192),
    renderIcon(meta, 512),
  ]);
  return { og, icon192, icon512 };
}
