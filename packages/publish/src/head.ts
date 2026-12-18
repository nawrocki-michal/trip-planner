import { BRAND, t } from '@trip-planner/i18n';
import type { PaletteId, SceneId, TripDocument } from '@trip-planner/schema';
import { PALETTE_TOKENS } from '@trip-planner/theme';

/** What the edge needs to render link previews without loading the whole trip. */
export interface PublishedMeta {
  slug: string;
  version: number;
  title: string;
  subtitle: string;
  dates: { start: string; end: string };
  palette: PaletteId;
  scene: SceneId;
  published_at: string;
}

export function metaFromDoc(doc: TripDocument, slug: string, version: number, now: string): PublishedMeta {
  return {
    slug,
    version,
    title: doc.meta.title,
    subtitle: doc.meta.subtitle,
    dates: doc.meta.dates,
    palette: doc.theme.palette,
    scene: doc.theme.scene,
    published_at: now,
  };
}

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

/** JSON inside <script type="application/json">: no "</script>", no HTML comments, no U+2028. */
export function scriptJson(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

export function tripHead(meta: PublishedMeta, origin: string): string {
  const base = `${origin}/t/${meta.slug}`;
  const description = meta.subtitle;
  const title = `${meta.title} · ${BRAND}`;
  const theme = PALETTE_TOKENS[meta.palette].light['--accent']!;
  const v = `v=${meta.version}`;
  const tags: [string, string, string][] = [
    ['property', 'og:type', 'website'],
    ['property', 'og:site_name', BRAND],
    ['property', 'og:title', meta.title],
    ['property', 'og:description', description],
    ['property', 'og:url', base],
    ['property', 'og:image', `${base}/og.png?${v}`],
    ['property', 'og:image:width', '1200'],
    ['property', 'og:image:height', '630'],
    ['property', 'og:image:alt', meta.title],
    ['property', 'og:locale', 'en_GB'],
    ['name', 'twitter:card', 'summary_large_image'],
    ['name', 'description', description],
    ['name', 'theme-color', theme],
    ['name', 'robots', 'noindex'],
  ];
  return [
    `<title>${escapeHtml(title)}</title>`,
    ...tags.map(([attr, key, val]) => `<meta ${attr}="${key}" content="${escapeHtml(val)}">`),
    `<link rel="manifest" href="/t/${meta.slug}/manifest.webmanifest?${v}">`,
    `<link rel="apple-touch-icon" href="/t/${meta.slug}/icon-192.png?${v}">`,
    `<link rel="canonical" href="${escapeHtml(base)}">`,
  ].join('\n    ');
}

/** Fills the placeholders in the renderer shell (apps/renderer/trip.html). */
export function injectShell(shell: string, parts: { head?: string; data?: unknown }): string {
  // Replacer functions: trip text may contain "$'" or "$&", which string replacements interpret.
  let html = shell;
  const head = parts.head;
  if (head) html = html.replace(/<title>[^<]*<\/title>/, '').replace('<!--trip-head-->', () => head);
  if (parts.data !== undefined) {
    const tag = `<script type="application/json" id="trip-data">${scriptJson(parts.data)}</script>`;
    html = html.replace('<!--trip-data-->', () => tag);
  }
  return html;
}

export function notFoundHead(): string {
  return `<title>${escapeHtml(t('app.not_found'))}</title><meta name="robots" content="noindex">`;
}
