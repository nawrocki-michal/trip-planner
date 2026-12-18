import { PALETTE_TOKENS } from '@trip-planner/theme';
import type { PublishedMeta } from './head.ts';

/** Per-trip PWA manifest: installs as its own app, scoped to the trip URL. */
export function tripManifest(meta: PublishedMeta) {
  const p = PALETTE_TOKENS[meta.palette].light;
  const base = `/t/${meta.slug}`;
  return {
    id: base,
    name: meta.title,
    short_name: meta.title.length > 12 ? meta.title.split(' ')[0]!.slice(0, 12) : meta.title,
    description: meta.subtitle,
    lang: 'en',
    start_url: `${base}?src=pwa`,
    scope: `${base}`,
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#EEF2F5',
    theme_color: p['--accent'],
    icons: [
      { src: `${base}/icon-192.png?v=${meta.version}`, sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: `${base}/icon-512.png?v=${meta.version}`, sizes: '512x512', type: 'image/png', purpose: 'any' },
      {
        src: `${base}/icon-512.png?v=${meta.version}`,
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  };
}
