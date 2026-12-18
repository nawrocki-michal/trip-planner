import { HttpsUrl } from '@trip-planner/schema';

/**
 * Inspiration ingest, step 1 (docs/architecture.md): TikTok oEmbed, no API key.
 * We only call the fixed oEmbed endpoint with the user's URL as a parameter (no fetching
 * of arbitrary user-supplied hosts), and copy the thumbnail because TikTok CDN links expire.
 *
 * Since December 2026 oEmbed returns only the player (no title, author or thumbnail) and
 * fails for short links, so the author comes from the URL, short links are resolved with
 * one redirect lookup, and the description is pasted by the user (add_inspiration `text`).
 * Fields oEmbed still returns are used.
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

/** "@handle" from https://www.tiktok.com/@handle/video/123 (or /photo/123). */
export function tiktokAuthor(url: string): string | null {
  try {
    return /^\/@([A-Za-z0-9._]{1,40})\/(?:video|photo)\/\d+/.exec(new URL(url).pathname)?.[1] ?? null;
  } catch {
    return null;
  }
}

const SHORT_HOSTS = /^(vm|vt)\.tiktok\.com$/;
const CANONICAL_HOSTS = /^(www\.|m\.)?tiktok\.com$/;

/**
 * Resolves a share link (vm.tiktok.com/…, vt.tiktok.com/…, tiktok.com/t/…) to the canonical
 * video URL with one request that does not follow redirects. Only TikTok hosts are fetched
 * and only a tiktok.com target is accepted; anything else returns null (keep the short link).
 */
export async function resolveTiktokShortLink(url: string, fetchImpl: typeof fetch): Promise<string | null> {
  const u = new URL(url);
  const short =
    SHORT_HOSTS.test(u.hostname) || (CANONICAL_HOSTS.test(u.hostname) && u.pathname.startsWith('/t/'));
  if (!short) return null;
  const res = await fetchImpl(u, { redirect: 'manual', signal: AbortSignal.timeout(8000) });
  const location = res.status >= 300 && res.status < 400 ? res.headers.get('location') : null;
  if (!location) return null;
  let target: URL;
  try {
    target = new URL(location, u);
  } catch {
    return null;
  }
  if (target.protocol !== 'https:' || !CANONICAL_HOSTS.test(target.hostname)) return null;
  if (!tiktokAuthor(target.toString())) return null;
  return `https://www.tiktok.com${target.pathname}`;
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
