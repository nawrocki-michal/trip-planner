import { HttpsUrl } from '@trip-planner/schema';

/**
 * Inspiration ingest, step 1 (docs/architecture.md): TikTok oEmbed, no API key.
 * We only call the fixed oEmbed endpoint with the user's URL as a parameter (no fetching
 * of arbitrary user-supplied hosts), and copy the thumbnail because TikTok CDN links expire.
 */
const TIKTOK_HOSTS = /^(www\.|m\.|vm\.|vt\.)?tiktok\.com$/;

export function platformOf(raw: string): 'tiktok' | 'instagram' | 'youtube' | 'web' | null {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return null;
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
  if (TIKTOK_HOSTS.test(u.hostname)) return 'tiktok';
  if (/(^|\.)instagram\.com$/.test(u.hostname)) return 'instagram';
  if (/(^|\.)(youtube\.com|youtu\.be)$/.test(u.hostname)) return 'youtube';
  return 'web';
}

/** https link with a real domain (what Place.inspirations accepts), or null. http is upgraded. */
export function normalizeLink(raw: string): string | null {
  const r = HttpsUrl.safeParse(raw.trim().replace(/^http:\/\//i, 'https://'));
  return r.success ? r.data : null;
}

export interface OEmbed {
  caption: string;
  author: string | null;
  thumbnail_url: string | null;
}

export async function tiktokOEmbed(url: string, fetchImpl: typeof fetch): Promise<OEmbed | null> {
  const endpoint = new URL('https://www.tiktok.com/oembed');
  endpoint.searchParams.set('url', url);
  const res = await fetchImpl(endpoint, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) return null;
  const body = (await res.json()) as {
    title?: string;
    author_unique_id?: string;
    author_name?: string;
    thumbnail_url?: string;
  };
  return {
    caption: (body.title ?? '').slice(0, 2000),
    author: body.author_unique_id ?? body.author_name ?? null,
    thumbnail_url: body.thumbnail_url && /^https:\/\//.test(body.thumbnail_url) ? body.thumbnail_url : null,
  };
}

const MAX_THUMB = 2_000_000;

/** Downloads an image (only from TikTok's CDN, max 2 MB) so we can serve it ourselves. */
export async function fetchThumbnail(
  url: string,
  fetchImpl: typeof fetch,
): Promise<{ body: Uint8Array<ArrayBuffer>; type: string } | null> {
  const u = new URL(url);
  if (
    u.protocol !== 'https:' ||
    !/(^|\.)(tiktokcdn(-[a-z]+)?\.com|tiktokcdn\.com|ibytedtos\.com)$/.test(u.hostname)
  )
    return null;
  // No redirects (they could leave the CDN allowlist); size checked before reading the body.
  const res = await fetchImpl(u, { signal: AbortSignal.timeout(8000), redirect: 'error' });
  const type = res.headers.get('content-type') ?? '';
  if (!res.ok || !/^image\/(jpeg|png|webp)$/.test(type)) return null;
  const declared = Number(res.headers.get('content-length') ?? '0');
  if (declared > MAX_THUMB) return null;
  const buf = new Uint8Array(await res.arrayBuffer());
  return buf.byteLength > MAX_THUMB ? null : { body: buf, type };
}
