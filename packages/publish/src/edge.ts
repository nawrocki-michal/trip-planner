import { type EventSink, parseBeacon } from './analytics.ts';
import { type BlobReader, keys } from './blob.ts';
import { injectShell, notFoundHead, type PublishedMeta, tripHead } from './head.ts';
import { tripManifest } from './manifest.ts';
import { SECURITY_HEADERS } from './security.ts';
import { isSlug } from './slug.ts';

/** Runtime-agnostic request handler (Cloudflare Pages Functions in prod, Vite/Node locally). */
export interface EdgeEnv {
  blobs: BlobReader;
  /** The built renderer shell (trip.html). */
  shell: () => Promise<string>;
  events: EventSink;
  /** Salt for visitor hashes. */
  secret: string;
}

const ROUTE =
  /^\/t\/([a-z0-9-]{4,64})(?:\/(trip\.json|manifest\.webmanifest|og\.png|icon-192\.png|icon-512\.png))?\/?$/;

/** Thumbnails of inspirations copied to our storage (TikTok CDN links expire). */
const MEDIA = /^\/m\/([0-9a-f-]{36})\.(jpg|png|webp)$/;

const SHORT = 'public, max-age=60, stale-while-revalidate=600';
const LONG = 'public, max-age=31536000, immutable';

const json = (body: unknown, cache: string, type = 'application/json') =>
  new Response(JSON.stringify(body), {
    headers: { 'content-type': `${type}; charset=utf-8`, 'cache-control': cache },
  });

export async function handleRequest(req: Request, env: EdgeEnv): Promise<Response | null> {
  const url = new URL(req.url);

  if (url.pathname === '/api/e') {
    if (req.method !== 'POST') return new Response(null, { status: 405 });
    let body: unknown = null;
    try {
      body = JSON.parse(await req.text());
    } catch {
      /* invalid beacon: ignored */
    }
    const ev = await parseBeacon({
      body,
      ip:
        req.headers.get('cf-connecting-ip') ??
        req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ??
        '',
      userAgent: req.headers.get('user-agent') ?? '',
      now: new Date(),
      secret: env.secret,
    });
    // Only trips that exist count (landing visits carry the trip they came from, or none).
    if (ev && (ev.kind === 'landing' || (await env.blobs.get(keys.meta(ev.slug)))))
      await env.events.record(ev);
    return new Response(null, { status: 204 });
  }

  const media = MEDIA.exec(url.pathname);
  if (media && req.method === 'GET') {
    const img = await env.blobs.get(`media/${media[1]}.${media[2]}`);
    if (!img) return new Response('not found', { status: 404 });
    return new Response(img.body, {
      headers: {
        'content-type': img.contentType,
        'cache-control': LONG,
        'x-content-type-options': 'nosniff',
      },
    });
  }

  const m = ROUTE.exec(url.pathname);
  if (!m || req.method !== 'GET') return null;
  const slug = m[1]!;
  const file = m[2];
  if (!isSlug(slug)) return null;

  const metaBlob = await env.blobs.get(keys.meta(slug));
  if (!metaBlob) {
    if (file) return new Response('not found', { status: 404 });
    const html = injectShell(await env.shell(), { head: notFoundHead() });
    return new Response(html, {
      status: 404,
      headers: { ...SECURITY_HEADERS, 'content-type': 'text/html; charset=utf-8' },
    });
  }
  const meta = JSON.parse(new TextDecoder().decode(metaBlob.body)) as PublishedMeta;

  if (file === 'manifest.webmanifest') return json(tripManifest(meta), SHORT, 'application/manifest+json');
  if (file === 'trip.json') {
    const doc = await env.blobs.get(keys.current(slug));
    if (!doc) return new Response('not found', { status: 404 });
    return new Response(doc.body, {
      headers: { 'content-type': 'application/json', 'cache-control': SHORT },
    });
  }
  if (file) {
    const key = file === 'og.png' ? keys.og(slug) : keys.icon(slug, file === 'icon-192.png' ? 192 : 512);
    const img = await env.blobs.get(key);
    if (!img) return new Response('not found', { status: 404 });
    return new Response(img.body, {
      headers: { 'content-type': 'image/png', 'cache-control': url.searchParams.has('v') ? LONG : SHORT },
    });
  }

  const doc = await env.blobs.get(keys.current(slug));
  const html = injectShell(await env.shell(), {
    head: tripHead(meta, url.origin),
    ...(doc ? { data: JSON.parse(new TextDecoder().decode(doc.body)) } : {}),
  });
  return new Response(html, {
    headers: {
      ...SECURITY_HEADERS,
      'content-type': 'text/html; charset=utf-8',
      'cache-control': SHORT,
      'x-robots-tag': 'noindex',
    },
  });
}
